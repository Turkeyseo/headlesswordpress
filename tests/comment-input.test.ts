/**
 * postCommentAction is a server action, so it is a public endpoint that any
 * visitor can call directly: the form's `required` and `type="email"` constrain
 * nothing on the server. It used to forward content, author, email and url to
 * WordPress with no checks and no size limit of any kind.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import {
    MAX_AUTHOR_LENGTH,
    MAX_COMMENT_LENGTH,
    MAX_EMAIL_LENGTH,
    MAX_URL_LENGTH,
    validateCommentInput,
} from '../src/lib/comment-input.ts';

const valid = { postId: 7, content: 'Guzel yazi, tesekkurler.', author: 'Ayse', email: 'ayse@example.com' };

describe('validateCommentInput', () => {
    test('accepts an ordinary comment and trims it', () => {
        const r = validateCommentInput({ ...valid, content: '  bosluklu  ', author: ' Ayse ' });
        assert.equal(r.ok, true);
        if (r.ok) {
            assert.equal(r.value.content, 'bosluklu');
            assert.equal(r.value.author, 'Ayse');
            assert.equal(r.value.postId, 7);
            assert.equal(r.value.url, undefined);
        }
    });

    test('rejects an empty or whitespace-only comment', () => {
        for (const content of ['', '   ', '\n\t ']) {
            assert.equal(validateCommentInput({ ...valid, content }).ok, false, JSON.stringify(content));
        }
    });

    test('caps the comment, the name, the email and the website', () => {
        assert.equal(validateCommentInput({ ...valid, content: 'a'.repeat(MAX_COMMENT_LENGTH + 1) }).ok, false);
        assert.equal(validateCommentInput({ ...valid, content: 'a'.repeat(MAX_COMMENT_LENGTH) }).ok, true, 'exactly at the cap is fine');
        assert.equal(validateCommentInput({ ...valid, author: 'a'.repeat(MAX_AUTHOR_LENGTH + 1) }).ok, false);
        assert.equal(validateCommentInput({ ...valid, email: `${'a'.repeat(MAX_EMAIL_LENGTH)}@example.com` }).ok, false);
        assert.equal(validateCommentInput({ ...valid, url: `https://example.com/${'a'.repeat(MAX_URL_LENGTH)}` }).ok, false);
    });

    test('a megabyte of text is refused rather than forwarded', () => {
        const r = validateCommentInput({ ...valid, content: 'x'.repeat(1_000_000) });
        assert.equal(r.ok, false);
    });

    test('requires something that can be an address, without trying to validate one', () => {
        for (const email of ['', 'yok', 'a@b', 'a b@example.com', '@example.com', 'a@']) {
            assert.equal(validateCommentInput({ ...valid, email }).ok, false, email);
        }
        // Unusual but legitimate addresses must still get through to WordPress.
        for (const email of ['a+tag@example.co.uk', "o'brien@example.com", 'Ayse.Yilmaz@alt.example.org']) {
            assert.equal(validateCommentInput({ ...valid, email }).ok, true, email);
        }
    });

    test('a website must be http or https, if given at all', () => {
        assert.equal(validateCommentInput({ ...valid, url: 'https://ayse.example' }).ok, true);
        assert.equal(validateCommentInput({ ...valid, url: '' }).ok, true, 'empty means not given');
        for (const url of ['javascript:alert(1)', 'data:text/html,x', 'ftp://example.com', 'example.com', 'yok']) {
            assert.equal(validateCommentInput({ ...valid, url }).ok, false, url);
        }
    });

    test('the post id must be a positive integer', () => {
        for (const postId of [0, -1, 1.5, NaN, 'abc', null, undefined, {}]) {
            assert.equal(validateCommentInput({ ...valid, postId }).ok, false, String(postId));
        }
        assert.equal(validateCommentInput({ ...valid, postId: '7' }).ok, true, 'a numeric string is coerced');
    });

    test('a non-string field cannot slip through as an object', () => {
        assert.equal(validateCommentInput({ ...valid, content: { toString: () => 'x' } }).ok, false);
        assert.equal(validateCommentInput({ ...valid, author: ['Ayse'] }).ok, false);
        assert.equal(validateCommentInput({ ...valid, parentId: { id: 1 } }).ok, false);
    });

    test('parentId is optional and bounded', () => {
        assert.equal(validateCommentInput({ ...valid, parentId: 'cG9zdDox' }).ok, true);
        assert.equal(validateCommentInput({ ...valid, parentId: 'a'.repeat(101) }).ok, false);
    });
});
