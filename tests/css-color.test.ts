import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { safeCssColor, cssColorDeclaration } from '../src/lib/css-color.ts';

describe('safeCssColor', () => {
    test('accepts the hex forms', () => {
        for (const value of ['#fff', '#ffff', '#ffffff', '#ffffffaa', '#0070F3']) {
            assert.equal(safeCssColor(value), value, value);
        }
    });

    test('accepts colour functions, old and modern syntax', () => {
        for (const value of [
            'rgb(0, 112, 243)',
            'rgba(0,0,0,.5)',
            'rgb(0 112 243 / 50%)',
            'hsl(210, 100%, 50%)',
            'hsl(210 100% 50%)',
            'oklch(70% 0.1 200)',
            'lab(50% 40 59.5)',
            'color(display-p3 1 0.5 0)',
        ]) {
            assert.equal(safeCssColor(value), value, value);
        }
    });

    test('accepts keywords in any case', () => {
        assert.equal(safeCssColor('transparent'), 'transparent');
        assert.equal(safeCssColor('currentColor'), 'currentColor');
        assert.equal(safeCssColor('RED'), 'RED');
    });

    test('rejects the payload that actually executed', () => {
        // Measured: with this in site-config.json, the browser ran the script.
        const payload = 'red; } </style><script>window.__XSS_CALISTI = true;</script><style> .x {';
        assert.equal(safeCssColor(payload), null);
    });

    test('rejects anything that could leave the declaration', () => {
        for (const value of [
            '#fff; background: url(http://evil/x)',
            'red }',
            'red {',
            'red</style>',
            'red/*',
            '*/red',
            'url(javascript:alert(1))',
            'expression(alert(1))',
            "red'",
            'red"',
            '\\72 ed',
            'var(--x)',
            'attr(href)',
        ]) {
            assert.equal(safeCssColor(value), null, value);
        }
    });

    test('rejects empty, blank, overlong and non-strings', () => {
        for (const value of ['', '   ', 'x'.repeat(65), null, undefined, 42, {}, ['#fff']]) {
            assert.equal(safeCssColor(value), null, JSON.stringify(value));
        }
    });

    test('trims, because a config written by hand has spaces in it', () => {
        assert.equal(safeCssColor('  #ffffff  '), '#ffffff');
    });

    test('a 64-character value is the boundary, not a cliff', () => {
        assert.equal(safeCssColor('#' + 'a'.repeat(5)), null); // not a hex length
        assert.ok(safeCssColor('rgb(' + ' '.repeat(50) + '0,0,0)'));
    });
});

describe('cssColorDeclaration', () => {
    test('writes a declaration for a usable colour', () => {
        assert.equal(cssColorDeclaration('primary', '#0070f3'), '--primary: #0070f3;');
    });

    test('writes nothing at all for an unusable one, so the stylesheet default stands', () => {
        assert.equal(cssColorDeclaration('primary', 'red; } </style><script>x</script>'), '');
        assert.equal(cssColorDeclaration('primary', undefined), '');
    });
});
