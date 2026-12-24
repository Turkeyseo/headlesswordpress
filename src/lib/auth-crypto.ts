/**
 * Password hashing and stateless session tokens.
 *
 * Split out of `auth.ts` so it can be tested. That module imports
 * `next/headers` for the cookie helpers, which Node's test runner cannot
 * resolve, so importing it to test a hash function was impossible and the
 * security-critical half of auth went uncovered. Nothing here touches a
 * request; `auth.ts` re-exports all of it, so existing imports are unaffected.
 */

import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';

import { getSiteConfig } from './config.ts';

/** Exported because auth.ts sets the session cookie's max-age from it. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const SCRYPT_KEYLEN = 64;

// ---------------------------------------------------------------------------
// Password hashing
// ---------------------------------------------------------------------------

/** Hash a password with a random salt using scrypt. Format: `scrypt:salt:hash`. */
export function hashPassword(password: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
    return `scrypt:${salt}:${derived}`;
}

/**
 * Verify a password against a stored hash.
 * Supports both the new `scrypt:salt:hash` format and the legacy unsalted
 * SHA-256 hex digest. When a legacy hash matches, `needsUpgrade` is true so
 * the caller can re-hash and persist the stronger form.
 */
export function verifyPassword(
    password: string,
    stored: string | undefined
): { valid: boolean; needsUpgrade: boolean } {
    if (!stored) return { valid: false, needsUpgrade: false };

    if (stored.startsWith('scrypt:')) {
        const [, salt, hashHex] = stored.split(':');
        if (!salt || !hashHex) return { valid: false, needsUpgrade: false };
        const expected = Buffer.from(hashHex, 'hex');
        const derived = scryptSync(password, salt, expected.length || SCRYPT_KEYLEN);
        const valid = expected.length === derived.length && timingSafeEqual(expected, derived);
        return { valid, needsUpgrade: false };
    }

    // Legacy: unsalted single-round SHA-256 hex digest, kept only so an install
    // made before the scrypt format can still log in once -- `needsUpgrade`
    // then tells the caller to re-hash and persist the stronger form, which
    // actions.ts does on the spot.
    //
    // CodeQL flags this line (js/insufficient-password-hash) and is right about
    // what it sees: SHA-256 is not a password hash. It is not what new
    // passwords get, and this branch disappears from an install the first time
    // its owner signs in. See SECURITY.md.
    //
    // Only attempt it for something actually shaped like that digest. Anything
    // else is a malformed or truncated config value, and deriving a hash to
    // compare against it just burns CPU on a request that cannot succeed.
    if (!/^[0-9a-f]{64}$/i.test(stored)) return { valid: false, needsUpgrade: false };

    const legacy = createHash('sha256').update(password).digest('hex');
    const a = Buffer.from(legacy);
    const b = Buffer.from(stored);
    const valid = a.length === b.length && timingSafeEqual(a, b);
    return { valid, needsUpgrade: valid };
}

// ---------------------------------------------------------------------------
// Session tokens (stateless, HMAC-signed)
// ---------------------------------------------------------------------------

/** Generate a fresh random session secret (store this in config.auth.sessionSecret). */
export function generateSessionSecret(): string {
    return randomBytes(32).toString('hex');
}

/**
 * Resolve the secret used to sign/verify sessions, in priority order:
 *  1. SESSION_SECRET env var (recommended for production / multi-instance)
 *  2. The per-site secret persisted in config.auth.sessionSecret
 *  3. A value derived from the password hash (fallback for installs that
 *     predate sessionSecret — changing the password then invalidates sessions)
 * Returns null when no auth is configured at all (no valid session possible).
 */
function resolveSessionSecret(): string | null {
    const envSecret = process.env.SESSION_SECRET;
    if (envSecret && envSecret.length >= 16) return envSecret;

    const config = getSiteConfig();
    if (config.auth?.sessionSecret) return config.auth.sessionSecret;
    if (config.auth?.passwordHash) return `derived:${config.auth.passwordHash}`;
    return null;
}

/** Create a signed session token for the given username. */
export function createSessionToken(username: string): string | null {
    const secret = resolveSessionSecret();
    if (!secret) return null;

    const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
    const payload = `${encodeURIComponent(username)}.${expiresAt}`;
    const payloadB64 = Buffer.from(payload).toString('base64url');
    const sig = createHmac('sha256', secret).update(payloadB64).digest('base64url');
    return `${payloadB64}.${sig}`;
}

/** Verify a signed session token. Returns the username or null if invalid/expired. */
export function verifySessionToken(token: string | undefined): { username: string } | null {
    if (!token) return null;

    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;

    const secret = resolveSessionSecret();
    if (!secret) return null;

    const expectedSig = createHmac('sha256', secret).update(payloadB64).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    let payload: string;
    try {
        payload = Buffer.from(payloadB64, 'base64url').toString();
    } catch {
        return null;
    }

    const sep = payload.lastIndexOf('.');
    if (sep === -1) return null;
    const username = decodeURIComponent(payload.slice(0, sep));
    const expiresAt = Number(payload.slice(sep + 1));
    if (!expiresAt || Date.now() > expiresAt) return null;

    return { username };
}
