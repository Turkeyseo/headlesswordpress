// Central authentication module (server-only).
//
// Provides:
//  - Password hashing with salted scrypt (+ transparent upgrade from the
//    legacy unsalted SHA-256 hashes used by older installs).
//  - Stateless, HMAC-signed session tokens (tamper-proof, with expiry).
//  - Guards used by server actions / route handlers / server components.
//
// NOTE: This file imports `config` (which uses `fs`) and `next/headers`,
// so it must only ever be used on the server.

import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { getSiteConfig } from './config';

export const SESSION_COOKIE = 'manager_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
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

    // Legacy: unsalted single-round SHA-256 hex digest.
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

// ---------------------------------------------------------------------------
// Cookie helpers + guards
// ---------------------------------------------------------------------------

/** Issue a session cookie for the given user. */
export async function setSessionCookie(username: string): Promise<void> {
    const token = createSessionToken(username);
    if (!token) return;
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: SESSION_TTL_SECONDS,
    });
}

/** Clear the session cookie (logout). */
export async function clearSessionCookie(): Promise<void> {
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE);
}

/** Return the authenticated manager username from the request cookies, or null. */
export async function getSessionUser(): Promise<string | null> {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    return verifySessionToken(token)?.username ?? null;
}

/**
 * Why a manager request was allowed or refused.
 *
 *  - `authenticated`  – a valid signed session is present.
 *  - `unconfigured`   – brand new deployment, no site config yet: the install
 *                       wizard needs to run, so access is intentionally open.
 *  - `setup-required` – the site is live but has NO admin account. This happens
 *                       when `WORDPRESS_URL` is supplied by the environment
 *                       (which marks the site installed) or when the wizard was
 *                       completed without credentials. Previously this returned
 *                       "open", leaving the whole manager world-writable; it is
 *                       now refused and the operator is sent to the wizard to
 *                       create credentials.
 *  - `unauthenticated` – credentials exist but no valid session was presented.
 */
export type ManagerAccess =
    | 'authenticated'
    | 'unconfigured'
    | 'setup-required'
    | 'unauthenticated';

/** Classify the current request's manager access. */
export async function getManagerAccess(): Promise<ManagerAccess> {
    const config = getSiteConfig();

    if (config.auth?.passwordHash) {
        return (await getSessionUser()) !== null ? 'authenticated' : 'unauthenticated';
    }

    // No usable admin account on record.
    const siteIsLive = config.installed || !!config.wordpressUrl;
    return siteIsLive ? 'setup-required' : 'unconfigured';
}

/**
 * True when the request may use the manager.
 *
 * Access is granted for a valid session, or on a genuinely fresh deployment
 * that still has to run the install wizard. A site that is already serving
 * content but has no admin account is NOT granted access.
 */
export async function isManagerAuthenticated(): Promise<boolean> {
    const access = await getManagerAccess();
    return access === 'authenticated' || access === 'unconfigured';
}

/** Throw `Unauthorized` unless the request is allowed to use the manager. */
export async function requireManagerAuth(): Promise<void> {
    if (!(await isManagerAuthenticated())) {
        throw new Error('Unauthorized');
    }
}

// ---------------------------------------------------------------------------
// Login throttling
// ---------------------------------------------------------------------------

// The manager has a single account, so an unthrottled login form is a free
// offline-speed password oracle. This is a deliberately simple in-process
// limiter: it is per-instance (not shared across replicas) and resets on
// restart, which is enough to make online guessing impractical without adding
// a datastore dependency. Operators running multiple replicas behind a load
// balancer should also rate-limit `/manager/login` at the edge.
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

type LoginAttemptRecord = { failures: number; firstFailureAt: number; lockedUntil: number };
const loginAttempts = new Map<string, LoginAttemptRecord>();

/** Identify the caller for throttling. Falls back to a shared bucket. */
async function loginBucketKey(): Promise<string> {
    try {
        const { headers } = await import('next/headers');
        const h = await headers();
        const forwarded = h.get('x-forwarded-for');
        const ip = forwarded?.split(',')[0]?.trim() || h.get('x-real-ip');
        if (ip) return ip;
    } catch {
        // headers() is unavailable outside a request scope – fall through.
    }
    return 'global';
}

/** Seconds remaining on a lockout, or 0 when the caller may attempt a login. */
export async function getLoginLockoutSeconds(): Promise<number> {
    const record = loginAttempts.get(await loginBucketKey());
    if (!record) return 0;
    const remaining = record.lockedUntil - Date.now();
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

/** Record a failed login and lock the bucket once the threshold is crossed. */
export async function recordLoginFailure(): Promise<void> {
    const key = await loginBucketKey();
    const now = Date.now();
    const record = loginAttempts.get(key);

    if (!record || now - record.firstFailureAt > LOGIN_WINDOW_MS) {
        loginAttempts.set(key, { failures: 1, firstFailureAt: now, lockedUntil: 0 });
        return;
    }

    record.failures += 1;
    if (record.failures >= LOGIN_MAX_ATTEMPTS) {
        record.lockedUntil = now + LOGIN_LOCKOUT_MS;
        record.failures = 0;
        record.firstFailureAt = now;
    }
    loginAttempts.set(key, record);
}

/** Clear the throttle after a successful login. */
export async function clearLoginFailures(): Promise<void> {
    loginAttempts.delete(await loginBucketKey());
}
