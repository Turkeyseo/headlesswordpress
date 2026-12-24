/**
 * Comment content is visitor-supplied and was injected with
 * `dangerouslySetInnerHTML`. Because it arrives inside the server-rendered HTML
 * document rather than through client-side innerHTML, a `<script>` tag in it
 * executes -- measured in a browser: both `<script>` and `<img onerror>` ran,
 * and after the fix neither does while the comment's paragraph still renders.
 *
 * These cover the policy. The rendering that applies it lives in a .tsx, which
 * `node --test` cannot import (it strips types but cannot transform JSX), so the
 * end-to-end behaviour is verified against a built site instead.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import {
    ALLOWED_TAGS,
    DROP_ENTIRELY,
    filterAttributes,
    isSafeCommentHref,
} from '../src/lib/sanitize-comment-policy.ts';

describe('isSafeCommentHref', () => {
    test('allows the schemes a comment legitimately links with', () => {
        for (const href of [
            'https://example.com/a',
            'http://example.com',
            'mailto:someone@example.com',
            '/a-local-page',
            '#a-fragment',
        ]) {
            assert.equal(isSafeCommentHref(href), true, href);
        }
    });

    test('rejects every scheme that executes', () => {
        for (const href of [
            'javascript:alert(1)',
            'JavaScript:alert(1)',
            '  javascript:alert(1)',
            'jAvAsCrIpT:alert(1)',
            'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
            'vbscript:msgbox(1)',
            'file:///etc/passwd',
            '',
            '   ',
        ]) {
            assert.equal(isSafeCommentHref(href), false, JSON.stringify(href));
        }
    });

    test('a tab or newline inside the scheme does not sneak it past', () => {
        // Browsers strip these before resolving, so the guard must too.
        for (const href of ['java\tscript:alert(1)', 'java\nscript:alert(1)', 'java\rscript:alert(1)']) {
            assert.equal(isSafeCommentHref(href), false, JSON.stringify(href));
        }
    });
});

describe('filterAttributes', () => {
    test('drops every event handler, whatever its case', () => {
        const props = filterAttributes('a', {
            href: 'https://example.com',
            onclick: 'steal()',
            onError: 'steal()',
            ONMOUSEOVER: 'steal()',
        });
        assert.deepEqual(Object.keys(props).filter((k) => k.startsWith('on')), []);
        assert.equal(props.href, 'https://example.com');
    });

    test('drops style, class, id and anything else not on the list', () => {
        const props = filterAttributes('span', {
            style: 'position:fixed;inset:0',
            class: 'overlay',
            id: 'x',
            'data-x': '1',
        });
        assert.deepEqual(props, {});
    });

    test('forces rel and target on a link, so it passes no authority on', () => {
        const props = filterAttributes('a', { href: 'https://example.com' });
        assert.equal(props.rel, 'nofollow ugc noopener noreferrer');
        assert.equal(props.target, '_blank');
    });

    test('a javascript: href is removed, and with it the rel it would have got', () => {
        const props = filterAttributes('a', { href: 'javascript:alert(1)', title: 'tikla' });
        assert.equal(props.href, undefined);
        assert.equal(props.rel, undefined, 'an anchor without href must not be dressed as a link');
        assert.equal(props.title, 'tikla', 'a harmless attribute is still kept');
    });

    test('a tag with no allowlist keeps nothing at all', () => {
        assert.deepEqual(filterAttributes('p', { style: 'x', title: 'y' }), {});
    });
});

describe('the tag policy', () => {
    test('keeps ordinary formatting', () => {
        for (const tag of ['p', 'a', 'strong', 'em', 'code', 'pre', 'blockquote', 'ul', 'li', 'br']) {
            assert.equal(ALLOWED_TAGS.has(tag), true, tag);
        }
    });

    test('allows nothing that can execute or load', () => {
        for (const tag of ['script', 'iframe', 'object', 'embed', 'svg', 'style', 'noscript']) {
            assert.equal(ALLOWED_TAGS.has(tag), false, `${tag} is allowed`);
            assert.equal(DROP_ENTIRELY.has(tag), true, `${tag} is not dropped outright`);
        }
    });

    test('img is not allowed, because its handlers fire without any script tag', () => {
        assert.equal(ALLOWED_TAGS.has('img'), false);
    });

    test('form controls are not allowed, so a comment cannot phish', () => {
        for (const tag of ['form', 'input', 'button', 'textarea', 'select']) {
            assert.equal(ALLOWED_TAGS.has(tag), false, tag);
        }
    });
});
