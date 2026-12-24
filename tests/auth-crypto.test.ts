import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';

import {
    hashPassword,
    verifyPassword,
    generateSessionSecret,
    createSessionToken,
    verifySessionToken,
} from '../src/lib/auth-crypto.ts';

// Every session test pins the secret through the environment, which
// resolveSessionSecret() consults before anything on disk, so none of these
// depend on a site config being present.
const SECRET = 'test-secret-at-least-sixteen-chars';

describe('password hashing', () => {
    test('round-trips a correct password and rejects a wrong one', () => {
        const stored = hashPassword('correct horse battery staple');
        assert.equal(stored.split(':')[0], 'scrypt');
        assert.equal(stored.split(':').length, 3);

        assert.deepEqual(verifyPassword('correct horse battery staple', stored), {
            valid: true,
            needsUpgrade: false,
        });
        assert.equal(verifyPassword('wrong', stored).valid, false);
    });

    test('salts, so the same password hashes differently each time', () => {
        // Without this the hash of a common password is the same everywhere and
        // one leaked table breaks every install that shares it.
        const a = hashPassword('same-password');
        const b = hashPassword('same-password');
        assert.notEqual(a, b);
        assert.equal(verifyPassword('same-password', a).valid, true);
        assert.equal(verifyPassword('same-password', b).valid, true);
    });

    test('accepts a legacy unsalted SHA-256 hash and asks to be upgraded', () => {
        const legacy = createHash('sha256').update('old-password').digest('hex');
        assert.deepEqual(verifyPassword('old-password', legacy), {
            valid: true,
            needsUpgrade: true,
        });
        assert.equal(verifyPassword('not-it', legacy).valid, false);
    });

    test('refuses absent or malformed stored hashes', () => {
        for (const stored of [undefined, '', 'scrypt:', 'scrypt:onlysalt']) {
            assert.equal(verifyPassword('anything', stored).valid, false, String(stored));
        }
    });
});

describe('session tokens', () => {
    test('round-trips a username', () => {
        process.env.SESSION_SECRET = SECRET;
        const token = createSessionToken('admin');
        assert.ok(token);
        assert.deepEqual(verifySessionToken(token!), { username: 'admin' });
    });

    test('round-trips a username containing a dot and a space', () => {
        // The payload is joined with dots, so a dotted username is the obvious
        // way to break the parser if it split instead of taking the last one.
        process.env.SESSION_SECRET = SECRET;
        const token = createSessionToken('first.last admin');
        assert.deepEqual(verifySessionToken(token!), { username: 'first.last admin' });
    });

    test('rejects a tampered signature', () => {
        process.env.SESSION_SECRET = SECRET;
        const token = createSessionToken('admin')!;
        const [payload, sig] = token.split('.');
        const flipped = sig.slice(0, -1) + (sig.at(-1) === 'A' ? 'B' : 'A');
        assert.equal(verifySessionToken(`${payload}.${flipped}`), null);
    });

    test('rejects a tampered payload', () => {
        process.env.SESSION_SECRET = SECRET;
        const token = createSessionToken('admin')!;
        const forged = Buffer.from(`${encodeURIComponent('attacker')}.${Date.now() + 10_000}`)
            .toString('base64url');
        assert.equal(verifySessionToken(`${forged}.${token.split('.')[1]}`), null);
    });

    test('rejects a token signed with a different secret', () => {
        process.env.SESSION_SECRET = SECRET;
        const token = createSessionToken('admin')!;
        process.env.SESSION_SECRET = 'a-completely-different-secret-value';
        assert.equal(verifySessionToken(token), null);
    });

    test('rejects an expired token even though its signature is valid', () => {
        process.env.SESSION_SECRET = SECRET;
        const expired = Buffer.from(`${encodeURIComponent('admin')}.${Date.now() - 1000}`)
            .toString('base64url');
        const sig = createHmac('sha256', SECRET).update(expired).digest('base64url');
        assert.equal(verifySessionToken(`${expired}.${sig}`), null);
    });

    test('rejects absent and malformed tokens', () => {
        process.env.SESSION_SECRET = SECRET;
        for (const token of [undefined, '', 'nodot', 'too.many.dots']) {
            assert.equal(verifySessionToken(token), null, String(token));
        }
    });
});

test('generateSessionSecret returns 32 random bytes as hex', () => {
    const a = generateSessionSecret();
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.notEqual(a, generateSessionSecret());
});

test('does not attempt a legacy comparison against a malformed stored value', () => {
    // Anything that is neither the scrypt format nor a 64-char hex digest is a
    // broken config value, not a password hash. Deriving one to compare against
    // it cannot succeed, so the work is skipped.
    for (const stored of ['not-a-hash', 'z'.repeat(64), 'abc123', '0'.repeat(63)]) {
        assert.deepEqual(
            verifyPassword('anything', stored),
            { valid: false, needsUpgrade: false },
            stored.slice(0, 12)
        );
    }
    // A real legacy digest still works.
    const legacy = createHash('sha256').update('pw').digest('hex');
    assert.equal(verifyPassword('pw', legacy).valid, true);
});
