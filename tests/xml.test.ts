import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { xmlSafe, xmlEscape, cdata, rfc822 } from '../src/lib/xml.ts';

describe('characters XML cannot carry', () => {
    test('strips the control characters XML 1.0 forbids', () => {
        // Verified against a real XML parser: any one of these inside a CDATA
        // description makes the whole feed "not well-formed", so a reader
        // rejects every item, not the one post that carried it.
        for (const ch of ['\u0000', '\u0001', '\u0008', '\u000B', '\u000C', '\u001F']) {
            assert.equal(xmlSafe(`a${ch}b`), 'ab', `U+${ch.charCodeAt(0).toString(16)}`);
        }
    });

    test('keeps the three control characters XML allows', () => {
        assert.equal(xmlSafe('a\tb\nc\rd'), 'a\tb\nc\rd');
    });

    test('strips lone surrogates but keeps real astral characters', () => {
        assert.equal(xmlSafe('a\uD800b'), 'ab');
        assert.equal(xmlSafe('a\uDC00b'), 'ab');
        assert.equal(xmlSafe('tebrikler \u{1F389}'), 'tebrikler \u{1F389}');
    });

    test('cdata and xmlEscape both drop them', () => {
        assert.equal(cdata('a\u0000b'), '<![CDATA[ab]]>');
        assert.equal(xmlEscape('a\u0000b'), 'ab');
    });
});

describe('cdata', () => {
    test('neutralises an embedded terminator', () => {
        assert.equal(cdata('a ]]> b'), '<![CDATA[a ]]]]><![CDATA[> b]]>');
    });

    test('leaves angle brackets alone, which is the point of CDATA', () => {
        // stripHtml may now emit a literal '<' for prose like "a < b"; inside
        // CDATA that needs no escaping.
        assert.equal(cdata('a < b ve 3 > 1'), '<![CDATA[a < b ve 3 > 1]]>');
    });

    test('empty and nullish become an empty section', () => {
        assert.equal(cdata(''), '<![CDATA[]]>');
        assert.equal(cdata(null), '<![CDATA[]]>');
        assert.equal(cdata(undefined), '<![CDATA[]]>');
    });
});

describe('xmlEscape', () => {
    test('escapes all five predefined entities', () => {
        assert.equal(xmlEscape(`&<>"'`), '&amp;&lt;&gt;&quot;&apos;');
    });

    test('escapes the ampersand first, so entities are not double-escaped', () => {
        assert.equal(xmlEscape('a & b < c'), 'a &amp; b &lt; c');
        assert.equal(xmlEscape('&amp;'), '&amp;amp;');
    });

    test('nullish becomes empty', () => {
        assert.equal(xmlEscape(undefined), '');
        assert.equal(xmlEscape(null), '');
    });
});

describe('rfc822', () => {
    test('formats a date the way RSS 2.0 requires', () => {
        assert.match(rfc822('2026-12-23T10:00:00Z'), /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/);
    });

    test('falls back to now rather than emitting Invalid Date', () => {
        assert.match(rfc822('not-a-date'), /GMT$/);
        assert.match(rfc822(undefined), /GMT$/);
    });
});
