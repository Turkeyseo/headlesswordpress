import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Source-level guards, not behavioural ones.
 *
 * `updateAdminCredentials` and `getAdminUsername` both start by awaiting
 * `isManagerAuthenticated()`, which reads cookies, so calling them needs a Next
 * request context that this suite has no way to provide. What these checks pin
 * instead is the shape of the code that broke the credentials form, so the same
 * mistake cannot come back unnoticed. The behaviour itself was verified by
 * driving the manager in a browser: the form refuses a mismatch, reports
 * success, the old password stops working and the new one starts.
 */

const actions = readFileSync(new URL('../src/lib/actions.ts', import.meta.url), 'utf8');
/**
 * Comments are prose, not code. A check that greps a file cannot tell the two
 * apart, and the comment explaining this very bug names the expression it warns
 * against -- which failed the check the first time it ran.
 */
function withoutComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const dashboard = withoutComments(
    readFileSync(new URL('../src/app/manager/DashboardClient.tsx', import.meta.url), 'utf8'),
);

test('getConfig keeps auth out of what the client receives', () => {
    // The password hash and the session signing secret live under `auth`, and
    // getConfig must not return them. It used to strip them with its own inline
    // destructuring, which this test pinned by its exact text; it now calls the
    // shared toPublicConfig, so that the public pages and the manager agree on
    // what counts as a secret instead of each deciding separately. What the
    // stripping actually does is tested for real in tests/public-config.test.ts.
    const fn = actions.slice(actions.indexOf('export async function getConfig'));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    assert.match(body, /toPublicConfig\(getSiteConfig\(\)\)/);
    // Whichever way it is written, nothing from auth may be named in here.
    assert.doesNotMatch(body, /passwordHash/);
    assert.doesNotMatch(body, /sessionSecret/);
});

test('the credentials form does not read the username out of getConfig', () => {
    // This is the bug: getConfig strips `auth`, so `cfg.auth?.username` was
    // always undefined, the required field stayed empty, and the form could
    // never be submitted.
    assert.doesNotMatch(dashboard, /cfg\.auth\?\.username/);
    assert.match(dashboard, /getAdminUsername\(\)/);
});

test('getAdminUsername is behind the manager session and returns only a username', () => {
    const fn = actions.slice(actions.indexOf('export async function getAdminUsername'));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    assert.match(body, /isManagerAuthenticated\(\)/);
    assert.match(body, /username: getSiteConfig\(\)\.auth\?\.username/);
    // Nothing else from auth may leak through this door.
    assert.doesNotMatch(body, /passwordHash/);
    assert.doesNotMatch(body, /sessionSecret/);
});

test('an empty username is refused before anything is written', () => {
    const fn = actions.slice(actions.indexOf('export async function updateAdminCredentials'));
    const body = fn.slice(0, fn.indexOf('\n}\n'));
    const guard = body.indexOf('Username cannot be empty');
    const write = body.indexOf('updateSiteConfig(');
    assert.ok(guard !== -1, 'the blank-username guard is gone');
    assert.ok(write !== -1, 'updateAdminCredentials no longer writes anything');
    assert.ok(guard < write, 'the guard must come before the write');
});
