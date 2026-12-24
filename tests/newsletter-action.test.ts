import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readNewsletterAction } from '../src/lib/newsletter-action.ts';

test('a provider endpoint is accepted', () => {
    assert.equal(readNewsletterAction('https://ornek.us1.list-manage.com/subscribe/post'),
        'https://ornek.us1.list-manage.com/subscribe/post');
    assert.equal(readNewsletterAction('http://localhost:8080/subscribe'), 'http://localhost:8080/subscribe');
});

test('a path on the operator own site is accepted', () => {
    assert.equal(readNewsletterAction('/api/subscribe'), '/api/subscribe');
});

test('nothing configured means no form at all', () => {
    for (const empty of [undefined, null, '', '   ', 42, {}, ['/a']]) {
        assert.equal(readNewsletterAction(empty), null);
    }
});

test('a script or data URL can never become a form destination', () => {
    assert.equal(readNewsletterAction('javascript:alert(1)'), null);
    assert.equal(readNewsletterAction('JavaScript:alert(1)'), null);
    assert.equal(readNewsletterAction('data:text/html,<form>'), null);
    assert.equal(readNewsletterAction('vbscript:x'), null);
});

test('a protocol-relative URL is refused, since it leaves the site silently', () => {
    // //evil.example would post the address to another host with no scheme in sight.
    assert.equal(readNewsletterAction('//evil.example/collect'), null);
});

test('surrounding whitespace is forgiven, because a pasted URL carries it', () => {
    assert.equal(readNewsletterAction('  https://ornek.com/x  '), 'https://ornek.com/x');
});
