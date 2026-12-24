import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPublicConfig, findSecretKeys, SECRET_KEY_NAMES } from '../src/lib/public-config.ts';
import type { SiteConfig } from '../src/lib/config-types.ts';

const withAuth = (): SiteConfig =>
    ({
        installed: true,
        siteName: 'Example',
        wordpressUrl: 'https://wp.example.com',
        auth: {
            username: 'admin',
            passwordHash: 'scrypt:aaaa:bbbb',
            sessionSecret: 'cccc',
        },
        seo: { homepageTitle: 'Example' },
    }) as unknown as SiteConfig;

test('strips auth whole', () => {
    const pub = toPublicConfig(withAuth());
    assert.equal('auth' in pub, false);
});

test('keeps everything that is not auth', () => {
    const pub = toPublicConfig(withAuth());
    assert.equal(pub.siteName, 'Example');
    assert.equal(pub.wordpressUrl, 'https://wp.example.com');
    assert.equal(pub.seo?.homepageTitle, 'Example');
});

test('does not mutate the configuration it was given', () => {
    const original = withAuth();
    toPublicConfig(original);
    assert.equal(original.auth?.passwordHash, 'scrypt:aaaa:bbbb');
});

test('a config with no auth survives unchanged', () => {
    const { auth, ...noAuth } = withAuth();
    void auth;
    const pub = toPublicConfig(noAuth as SiteConfig);
    assert.equal(pub.siteName, 'Example');
});

test('no secret-shaped key survives, at any depth', () => {
    // The real guarantee: not "auth is gone" but "nothing a browser receives is
    // named like a secret". A token added later under a new path fails here.
    const pub = toPublicConfig(withAuth());
    assert.deepEqual(findSecretKeys(pub), []);
});

test('findSecretKeys reports the path, not just the fact', () => {
    assert.deepEqual(findSecretKeys({ auth: { passwordHash: 'x' } }), ['auth.passwordHash']);
    assert.deepEqual(findSecretKeys({ a: [{ token: 'x' }] }), ['a[0].token']);
    assert.deepEqual(findSecretKeys({ nested: { deep: { sessionSecret: 'x' } } }), [
        'nested.deep.sessionSecret',
    ]);
});

test('findSecretKeys finds the hash the public pages were leaking', () => {
    // Guards the check itself: if findSecretKeys silently stopped working, the
    // test above would pass on anything.
    assert.deepEqual(findSecretKeys(withAuth()), [
        'auth.passwordHash',
        'auth.sessionSecret',
    ]);
});

test('the secret list covers both fields the config type declares', () => {
    assert.ok(SECRET_KEY_NAMES.includes('passwordHash'));
    assert.ok(SECRET_KEY_NAMES.includes('sessionSecret'));
});

test('findSecretKeys handles values that are not objects', () => {
    assert.deepEqual(findSecretKeys(null), []);
    assert.deepEqual(findSecretKeys('string'), []);
    assert.deepEqual(findSecretKeys(42), []);
    assert.deepEqual(findSecretKeys(undefined), []);
});
