import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { stripHtml } from '../src/lib/utils.ts';

// stripHtml's scanner is the single HTML-to-text path in the project: excerpts,
// card summaries, heading text for the contents list, reading time and the meta
// description all end up here. It had no direct tests.

describe('prose that merely contains angle brackets', () => {
    test('keeps a comparison intact', () => {
        assert.equal(stripHtml('Fiyat 5 < 10 ve 3 > 1 olmali'), 'Fiyat 5 < 10 ve 3 > 1 olmali');
    });

    test('does not truncate at a < with no > after it', () => {
        // The worst shape: everything after the < used to be dropped, so one
        // stray angle bracket emptied an excerpt, a description and a reading
        // time at once.
        assert.equal(stripHtml('x < y ise sonuc dogrudur'), 'x < y ise sonuc dogrudur');
        assert.equal(stripHtml('a < b'), 'a < b');
        assert.equal(stripHtml('metin <'), 'metin <');
    });
});

describe('markup that is not an element', () => {
    test('drops a CDATA section including any > inside it', () => {
        assert.equal(stripHtml('<![CDATA[ gizli > veri ]]><p>Gercek</p>'), 'Gercek');
    });

    test('drops a doctype and a comment', () => {
        assert.equal(stripHtml('<!DOCTYPE html><p>Gercek</p>'), 'Gercek');
        assert.equal(stripHtml('<!-- not --><p>Gercek</p>'), 'Gercek');
    });
});

describe('the cases a tag regex gets wrong', () => {
    test('a quoted attribute may contain < and >', () => {
        assert.equal(stripHtml('a <b c="<script>"> d'), 'a d');
    });

    test('removing one construct never splices a live tag together', () => {
        const out = stripHtml('<scr<script>x</script>ipt>metin');
        assert.ok(!/<[a-zA-Z!/?]/.test(out), `live tag in ${JSON.stringify(out)}`);
    });

    test('an opaque element loses its contents too', () => {
        assert.equal(stripHtml('<script>alert(1)</script><p>Metin</p>'), 'Metin');
        assert.equal(stripHtml('<style>.a{color:red}</style><p>Metin</p>'), 'Metin');
    });
});

describe('plain-text guarantee', () => {
    for (const payload of [
        '<<script>alert(1)</script>',
        '< script>alert(1)</script>',
        '<scr<script>ipt>alert(1)</script>',
        '<img src=x onerror=alert(1)>',
        '<svg/onload=alert(1)>',
        'a < b <script>alert(1)</script>',
    ]) {
        test(`no live tag survives ${JSON.stringify(payload)}`, () => {
            assert.ok(!/<[a-zA-Z!/?]/.test(stripHtml(payload)));
        });
    }
});

describe('word boundaries', () => {
    test('a tag separates words', () => {
        assert.equal(stripHtml('<p>bir</p><p>iki</p>'), 'bir iki');
        assert.equal(stripHtml('a<br/>b'), 'a b');
    });
});
