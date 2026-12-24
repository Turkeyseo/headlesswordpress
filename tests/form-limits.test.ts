import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    checkFormDataLimits,
    MAX_FORM_BYTES,
    MAX_FORM_FIELDS,
    MAX_FIELD_BYTES,
} from '../src/lib/form-limits.ts';

const form = (entries: [string, unknown][]) => ({
    entries: () => entries[Symbol.iterator](),
});

test('an ordinary contact form passes', () => {
    const r = checkFormDataLimits(form([
        ['your-name', 'Tahir'],
        ['your-email', 'someone@example.com'],
        ['your-subject', 'Hello'],
        ['your-message', 'I would like to ask about your services.'],
        ['_wpcf7', '123'],
        ['_wpcf7_unit_tag', 'wpcf7-f123-p1-o1'],
    ]));
    assert.equal(r.ok, true);
});

test('an empty form passes -- Contact Form 7 decides what is required', () => {
    assert.equal(checkFormDataLimits(form([])).ok, true);
});

test('too many fields is refused', () => {
    const entries: [string, unknown][] = [];
    for (let i = 0; i <= MAX_FORM_FIELDS; i++) entries.push([`f${i}`, 'x']);
    const r = checkFormDataLimits(form(entries));
    assert.equal(r.ok, false);
    assert.match(r.ok === false ? r.message : '', /fields/i);
});

test('exactly the field limit still passes', () => {
    const entries: [string, unknown][] = [];
    for (let i = 0; i < MAX_FORM_FIELDS; i++) entries.push([`f${i}`, 'x']);
    assert.equal(checkFormDataLimits(form(entries)).ok, true);
});

test('one enormous text field is refused', () => {
    const r = checkFormDataLimits(form([['your-message', 'X'.repeat(MAX_FIELD_BYTES + 1)]]));
    assert.equal(r.ok, false);
    assert.match(r.ok === false ? r.message : '', /shorten/i);
});

test('a long but reasonable message passes', () => {
    assert.equal(checkFormDataLimits(form([['your-message', 'X'.repeat(5000)]])).ok, true);
});

test('a multibyte field is measured in bytes, not characters', () => {
    // 'ş' is two bytes in UTF-8, so half as many characters reach the limit.
    const chars = Math.floor(MAX_FIELD_BYTES / 2) + 1;
    const r = checkFormDataLimits(form([['your-message', 'ş'.repeat(chars)]]));
    assert.equal(r.ok, false);
});

test('an attachment is allowed past the per-field limit', () => {
    // A file is meant to be large; the total is what bounds it.
    const file = { size: MAX_FIELD_BYTES * 4, name: 'photo.jpg' };
    assert.equal(checkFormDataLimits(form([['your-file', file]])).ok, true);
});

test('a file beyond the total is refused', () => {
    const file = { size: MAX_FORM_BYTES + 1, name: 'huge.zip' };
    const r = checkFormDataLimits(form([['your-file', file]]));
    assert.equal(r.ok, false);
    assert.match(r.ok === false ? r.message : '', /larger than/i);
});

test('the three limits are consistent with each other', () => {
    // The field count and the per-field ceiling already bound a text-only
    // submission below the total, so text can never reach the total cap and the
    // messages cannot contradict each other. Written as a test because raising
    // either of the first two past this point would change which limit a visitor
    // is told about -- and because my first attempt at this test asserted the
    // opposite and was simply wrong about the arithmetic.
    assert.ok(
        MAX_FORM_FIELDS * MAX_FIELD_BYTES < MAX_FORM_BYTES,
        `${MAX_FORM_FIELDS} x ${MAX_FIELD_BYTES} should stay under ${MAX_FORM_BYTES}`,
    );

    // So the largest possible text-only submission passes, and the total is
    // there for uploads.
    const entries: [string, unknown][] = [];
    for (let i = 0; i < MAX_FORM_FIELDS; i++) entries.push([`f${i}`, 'x'.repeat(MAX_FIELD_BYTES)]);
    assert.equal(checkFormDataLimits(form(entries)).ok, true);
});

test('the measured attack is refused', () => {
    // What was relayed in full before this existed: one 2 MiB field and 200
    // invented ones, 2,136,713 bytes in total.
    const entries: [string, unknown][] = [['your-message', 'X'.repeat(2 * 1024 * 1024)]];
    for (let i = 0; i < 200; i++) entries.push([`uydurma-alan-${i}`, 'y'.repeat(100)]);
    assert.equal(checkFormDataLimits(form(entries)).ok, false);
});

test('a real FormData works, not just the test double', () => {
    const fd = new FormData();
    fd.append('your-name', 'Tahir');
    fd.append('your-message', 'Merhaba');
    assert.equal(checkFormDataLimits(fd).ok, true);

    const big = new FormData();
    big.append('your-message', 'X'.repeat(MAX_FIELD_BYTES + 1));
    assert.equal(checkFormDataLimits(big).ok, false);
});
